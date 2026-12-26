"""Local subprocess SQLSTATE only, not a real DB connector."""
class DBError(Exception):
 def __init__(self,code,message):
  super().__init__(message);self.sqlstate=code
class Jsonb:
 def __init__(self,obj):self.obj=obj

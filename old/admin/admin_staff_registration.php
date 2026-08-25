<?php
include("session_making.php");	
 include("registration_action.php");
 

?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
<title>Universal Admin</title>
<script language="javascript">
function check()
{
valid=document.registerForm;
 if(valid.eid.value=="")
 {
	  alert("please enter your staff id");
	   valid.eid.focus(); 
	   return false;	
 } 
 
 
 if(valid.staffname.value=="")
 {
	  alert("please enter staff name");
	   valid.staffname.focus(); 
	   return false;	
 } 
 
 var filter  = /^([a-zA-Z0-9_\.\-])+\@(([a-zA-Z0-9\-])+\.)+([a-zA-Z0-9]{2,4})+$/;
	if(valid.email.value=="") 
	{  
		alert("Please enter your emailid");	
		valid.email.focus(); 
		return false;
	}
	else if (!(filter.test(valid.email.value)))
	 {  
	 alert("Please enter valid emailid");
	 valid.email.focus();
	  return false;	
	}	
 
 
 if(valid.uname.value=="")
 {
	  alert("please enter your user name");
	   valid.uname.focus(); 
	   return false;	
 } 
 
 if(valid.pass.value=="")
 { 
	 alert("please enter your password"); 
	 valid.pass.focus();
	  return false;	
 }
 
 if(valid.repass.value=="")
 { 
	 alert("Re enter your password"); 
	 valid.repass.focus();
	  return false;	
 }
	
}
	</script>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />
</head>

<body>
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Staff Registration</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form id="registerForm" name="registerForm" method="post" action="" onSubmit="return check();">
                       <p>&nbsp;</p>
                         <table width="422" height="257" border="0" cellpadding="0" cellspacing="0">
                           <tr>
                             <td width="189" align="left" valign="middle" class="formtxt">Emp Id</td>
                             <td width="310" align="left" valign="middle"><label>
                               <input name="eid" type="text" id="eid" size="15" />
                             </label></td>
                           </tr>
                           <tr>
                             <td align="left" valign="middle" class="formtxt">Staff Name</td>
                             <td align="left" valign="middle"><label>
                               <input name="staffname" type="text" id="staffname" size="15" />
                             </label></td>
                           </tr>
                           <tr>
                             <td align="left" valign="middle" class="formtxt">Mail</td>
                             <td align="left" valign="middle"><label>
                               <input name="email" type="text" id="email" size="15" />
                             </label></td>
                           </tr>
                           <tr>
                             <td align="left" valign="middle" class="formtxt">User Name</td>
                             <td align="left" valign="middle"><label>
                               <input name="uname" type="text" id="uname" size="15" />
                             </label></td>
                           </tr>
                           <tr>
                             <td align="left" valign="middle" class="formtxt">Password</td>
                             <td align="left" valign="middle"><label>
                               <input name="pass" type="password" id="pass" size="15" />
                             </label></td>
                           </tr>
                           <tr>
                             <td align="left" valign="middle" class="formtxt">Retype Password</td>
                             <td align="left" valign="middle"><label>
                               <input name="repass" type="password" id="repass" size="15" />
                             </label></td>
                           </tr>
                           <tr>
                             <td align="left" valign="middle" class="formtxt">Designation</td>
                             <td align="left" valign="middle"><label>
                               <select name="dest" id="dest">
                                 <option value="0" selected="selected">-[select]-</option>
                                 <option value="Admin">Admin</option>
                                 <option value="Staff">Staff</option>
                                                                                             </select>
                             <br />
                             </label></td>
                           </tr>
                           <tr>
                             <td align="left" valign="middle" class="formtxt">Status</td>
                             <td align="left" valign="middle"><label>
                               <select name="rstatus" id="rstatus">
                                 <option value="0" selected="selected">-[select]-</option>
                                 <option value="Active">Active</option>
                                 <option value="InActive">InActive</option>
                               </select>
                             </label></td>
                           </tr>
                           <tr>
                             <td colspan="2" align="center" valign="middle" class="formtxt"><label>
                               <input type="submit" name="registration_submit" id="registration_submit" value="Submit" />
                             </label></td>
                           </tr>
                         </table>
                         <p><?php echo $result;?></p>
                       <p>&nbsp;</p>
                       </form>
          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg">&nbsp;</td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><?php include("admin_footer.php");?></td>
  </tr>
</table>
</body>
</html>

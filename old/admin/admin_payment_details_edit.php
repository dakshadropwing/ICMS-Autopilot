<?php

 include('session_making.php');
 include("payment_edit_action.php");	

 $uid=$_REQUEST['id'];
 
 $qu="select * from t_payment where f_paid='$uid'";
$sq=mysql_query($qu);
$ro=mysql_fetch_array($sq);

 $ano=$ro['f_awbno'];
 $totam=$ro['f_tot_amon'];
 $cheque=$ro['f_cheno'];
 $datedue=$ro['f_paydat'];
 $payam=$ro['f_payable'];
 

?>
<link rel="stylesheet" href="calendar.css" />
<link href="styles.css" rel="stylesheet" type="text/css" />
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />

<script language="JavaScript" src="calendar_eu.js"></script>
<script language="javascript" src="showcalendar.js"></script>
<script type="text/javascript" src="awbno.js"> </script>

<script type="text/javascript" language="javascript">
function reloadfunction(form)
{
form.method="post";
form.action="admin_shipment_details.php";
form.submit();
}
</script>

<script language="javascript">
function check()
{
valid=document.form2;

var str2=valid.tamount.value;
	str2=str2.toString();
    if(valid.tamount.value=="") 
	{ 
	 alert("Please enter total amount");
	valid.tamount.focus();
	 return false;	
	}
    else if(isNaN(str2))
	{ 
	alert("amount must be in number");
	 valid.tamount.focus(); 
	 return false;	
	}
	

 var str3=valid.pamount.value;
	str3=str3.toString();
    if(valid.pamount.value=="") 
	{ 
	 alert("Please enter payment amount");
	valid.pamount.focus();
	 return false;	
	}
    else if(isNaN(str3))
	{ 
	alert("amount must be in number");
	 valid.pamount.focus(); 
	 return false;	
	}
	

}
	</script>
	
<script language="javascript">
function check1()
{
valid1=document.form3;

var str4=valid1.totalam.value;
	str4=str4.toString();
    if(valid1.totalam.value=="") 
	{ 
	 alert("Please enter total amount");
	valid1.totalam.focus();
	 return false;	
	}
    else if(isNaN(str4))
	{ 
	alert("amount must be in number");
	 valid1.totalam.focus(); 
	 return false;	
	}
	

 var str5=valid1.balance.value;
	str5=str5.toString();
    if(valid1.balance.value=="") 
	{ 
	 alert("Please enter balance amount");
	valid1.balance.focus();
	 return false;	
	}
    else if(isNaN(str5))
	{ 
	alert("amount must be in number");
	 valid1.balance.focus(); 
	 return false;	
	}
	

}
	</script>
	
<script language="javascript">
function check2()
{
valid2=document.form1;

var str6=valid2.chno.value;
	str6=str6.toString();
    if(valid2.chno.value=="") 
	{ 
	 alert("Please enter cheque no");
	valid2.chno.focus();
	 return false;	
	}
    else if(isNaN(str6))
	{ 
	alert("cheque no must be in number");
	 valid2.chno.focus(); 
	 return false;	
	}
	
if(valid2.bank.value=="")
 {
	  alert("please enter bank name");
	   valid2.bank.focus(); 
	   return false;	
 } 
 
 if(valid2.bname.value=="")
 {
	  alert("please enter branch name");
	   valid2.bname.focus(); 
	   return false;	
 } 

 var str6=valid2.amoun.value;
	str6=str6.toString();
    if(valid2.amoun.value=="") 
	{ 
	 alert("Please enter amount");
	valid2.amoun.focus();
	 return false;	
	}
    else if(isNaN(str6))
	{ 
	alert("amount must be in number");
	 valid2.amoun.focus(); 
	 return false;	
	}
	

}
	</script>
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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Payment Modify Details</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
       
                     <br />
                       <table width="50%" height="100" border="0" cellpadding="0" cellspacing="0">
                         
                         <tr>
                           <td align="center" valign="top" class="formpad" id="formbor"><form id="form3" name="form3" method="post" action="" onSubmit="return check1();">
                             <table width="96%" border="0" cellpadding="0" cellspacing="0">
                               <tr>
                                 <td width="100%"><table width="100%" height="250" border="0" align="center" cellpadding="0" cellspacing="0">
                                     
                                     <tr>
                                       <td width="48%" height="30" class="formtxt">Airway Bill No</td>
                                       <td width="52%" height="30"><label>
                                         <input name="awbno1" type="text" id="awbno1" size="15" value="<?php echo $ano; ?>" readonly>
                                       </label></td>
                                     </tr>
                                     <tr>
                                       <td height="30" class="formtxt">Total Amount</td>
                                       <td height="30">
                                       <input name="totalam1" type="text" id="totalam1" size="15" value="<?php echo $totam; ?>" readonly />                                       </td>
                                     </tr>
                                     <tr>
                                       <td height="30" class="formtxt">Cheque No </td>
                                       <td height="30"><label>
                                         <input name="cheno1" type="text" size="15" id="cheno1" value="<?php echo $cheque; ?>">
                                       </label></td>
                                     </tr>
                                     <tr>
                                       <td height="30" class="formtxt">Due Date</td>
                                       <td height="30"><input name="ddat1" type="text" id="ddat1" size="15" value="<?php echo $datedue; ?>"/>
                                       <script language="JavaScript" type="text/javascript">
                                
                                new tcal ({                                
                                // form name                                
                                'formname': 'form3',                                
                                // input name                                
                                'controlname': 'ddat1'
                                 });
                                 </script></td>
                                     </tr>
                                     <tr>
                                       <td height="30" class="formtxt">Payable amount</td>
                                       <td height="30"><input name="payable1" type="text" id="payable1" size="15" value="<?php echo $payam; ?>"/></td>
                                     </tr>
                                     <tr>
                                       <td height="30" colspan="2" align="center" valign="middle"><label>
                                         <input type="submit" name="credit_modify" id="credit_modify" value="Submit" />
                                       </label></td>
                                     </tr>
                                     <tr>
                                       <td height="30" colspan="2" align="center" valign="middle"><?php echo $result2;?></td>
                                     </tr>
                                 </table></td>
                               </tr>
                             </table>
                           </form>						   </td>
                         </tr>
                       </table>
                      
                    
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

<?php
include("session_making.php");
include("payment_action.php");	
?>
<link rel="stylesheet" href="calendar.css" />
<link href="styles.css" rel="stylesheet" type="text/css" />
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link rel="stylesheet" href="calendar.css" />
<script language="JavaScript" src="calendar_eu.js"></script>
<script language="javascript" src="showcalendar.js"></script>
<script type="text/javascript" src="awbno.js"> </script>
<script language="JavaScript" src="credit_pay.js"></script>
<script language="JavaScript" src="cash_pay.js"></script>
<script type="text/javascript" language="javascript">
function reloadfunction(form)
{
form.method="post";
form.action="admin_shipment_details.php";
form.submit();
}
</script>



	
<script language="javascript">
function check1()
{
valid1=document.form3;

var str4=valid1.awbno.value;
	str4=str4.toString();
    if(valid1.awbno.value=="") 
	{ 
	 alert("Please enter AWB no");
	valid1.awbno.focus();
	 return false;	
	}
    else if(isNaN(str4))
	{ 
	alert("airway be in number");
	 valid1.awbno.focus(); 
	 return false;	
	}
	

 var str5=valid1.payable.value;
	str5=str5.toString();
    if(valid1.payable.value=="") 
	{ 
	 alert("Please enter payable amount");
	valid1.payable.focus();
	 return false;	
	}
    else if(isNaN(str5))
	{ 
	alert("amount must be in number");
	 valid1.payable.focus(); 
	 return false;	
	}
	

}
	</script>
	<script type="text/javascript">
function typch12()
{
   ty = document.getElementById("paytype").value;
   document.getElementById("typehid").value=ty;

}

function typcha12()
{
   tyh = document.getElementById("typehid").value;
 document.getElementById("paytype").value=tyh;

}
</script>

<body onLoad="typcha12();" >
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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Payment Details</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
       
                     <form name="form1" method="post" action="">
                       <table width="100%" border="0" cellspacing="0" cellpadding="0">
                         <tr>
                           <td width="36%" align="left" valign="middle">&nbsp;</td>
                           <td width="17%" align="left" valign="middle"><span class="formtxt">Chose The Payment</span></td>
                           <td width="42%" height="30" align="left" valign="middle">
                           <select name="paytype" id="paytype" onChange="typch12();">
                             <option>-[select]-</option>
                             <option value="Cash">Cash</option>
                             <option value="Credit">Credit</option>
                           </select>
                           <label>
                           <input name="typehid" type="hidden" id="typehid" size="6" value="<?php echo $_POST['paytype'];?>">
                           </label></td>
                           <td width="5%">&nbsp;</td>
                         </tr>
                         <tr>
                           <td height="30" colspan="4" align="center" valign="middle"><input type="submit" name="payview" id="payview" value="view" /></td>
                         </tr>
                         <tr>
                           <td colspan="4" align="center" valign="middle">
                           <?php
								$select=$_REQUEST['paytype'];
								
								if($select=="Cash")
								{ 
								
								 ?>
                           <table width="40%" height="270" border="0" align="center" cellpadding="0" cellspacing="0">
                                     
<tr>
                                       <td width="48%" height="30" align="left" valign="middle" class="formtxt">Airway Bill No</td>
<td width="52%" height="30" align="left" valign="middle"><label>
                                         <input name="awbno" type="text" id="awbno" size="15" onBlur="findcash(this.value);">
                                       </label></td>
                             </tr>
                                     <tr>
                                       <td height="30" align="left" valign="middle" class="formtxt">Company name</td>
                                 <td height="30" align="left" valign="middle"><label>
                                         <input name="cacomname" type="text" id="cacomname" size="15" readonly>
                                       </label></td>
                             </tr>
                                     <tr>
                                       <td height="30" align="left" valign="middle" class="formtxt">Total Amount</td>
                                       <td height="30" align="left" valign="middle"><input name="caextam" type="text" id="caextam" size="15" readonly></td>
                                     </tr>
                                     <tr>
                                       <td height="30" align="left" valign="middle" class="formtxt">Balance Amount</td>
                                       <td width="15" height="30" align="left" valign="middle"><label>
                                         <input name="balanam" type="text" id="balanam" size="15" readonly>
                                       </label></td>
                                     </tr>
                                     <tr>
                                       <td height="30" align="left" valign="middle" class="formtxt">Excess Amount</td>
                                       <td height="30" align="left" valign="middle">
                                       <input name="catotalam" type="text" id="catotalam" size="15" readonly /> </td>
                             </tr>
                                     <tr>
                                       <td height="30" align="left" valign="middle" class="formtxt">Cash/Cheque No </td>
                                 <td height="30" align="left" valign="middle"><label>
                                         <input name="cacheno" type="text" size="15" id="cacheno">
                                       </label></td>
                             </tr>
                                     <tr>
                                       <td height="30" align="left" valign="middle" class="formtxt">Received Date</td>
                                       <td height="30" align="left" valign="middle"><input name="caddat" type="text" id="caddat" size="15" />
                                       <script language="JavaScript" type="text/javascript">
                                
                                new tcal ({                                
                                // form name                                
                                'formname': 'form1',                                
                                // input name                                
                                'controlname': 'caddat'
                                 });
                                 </script></td>
                             </tr>
                                     <tr>
                                       <td height="30" align="left" valign="middle" class="formtxt">Received amount</td>
                                       <td height="30" align="left" valign="middle"><input name="capayable" type="text" id="capayable" size="15" /></td>
                             </tr>
                                     <tr>
                                       <td height="30" colspan="2" align="center" valign="middle"><label>
                                         <input type="submit" name="cash_submit" id="cash_submit" value="Submit" />
                                       </label></td>
                                     </tr>
                                 </table>                           
                             <?php
									}
									if($select=="Credit")
									{
									?>
                           <table width="40%" height="270" border="0" align="center" cellpadding="0" cellspacing="0">
                             
  <tr>
    <td width="48%" height="30" align="left" valign="middle" class="formtxt">Invoice No</td>
<td width="52%" height="30" align="left" valign="middle"><label>
                                         <input name="inno" type="text" id="inno" size="15" onBlur="findcredit(this.value)" >
                                       </label></td>
                             </tr>
                             <tr>
                               <td height="30" align="left" valign="middle" class="formtxt">Company name</td>
                         <td height="30" align="left" valign="middle"><label>
                                 <input name="crcomname" type="text" id="crcomname" size="15" readonly>
                               </label></td>
                             </tr>
                             <tr>
                               <td height="30" align="left" valign="middle" class="formtxt">Total Amount</td>
                               <td height="30" align="left" valign="middle"><input name="crtotalam" type="text" id="crtotalam" size="15" onClick="findno()"  readonly/></td>
                             </tr>
                             <tr>
                               <td height="30" align="left" valign="middle" class="formtxt">Balance Amount</td>
                               <td height="30" align="left" valign="middle"><label>
                                 <input name="crbalance" type="text" id="crbalance" size="15" readonly>
                               </label></td>
                             </tr>
                             <tr>
                               <td height="30" align="left" valign="middle" class="formtxt">Excess Amount</td>
                         <td height="30" align="left" valign="middle"><label>
                                 <input name="crextam" type="text" id="crextam" size="15" readonly >
                               </label></td>
                             </tr>
                             <tr>
                               <td height="30" align="left" valign="middle" class="formtxt">Cheque No </td>
                         <td height="30" align="left" valign="middle"><label>
                                 <input name="crcheno" type="text" size="15" id="crcheno">
                               </label></td>
                             </tr>
                             <tr>
                               <td height="30" align="left" valign="middle" class="formtxt">Received Date</td>
                               <td height="30" align="left" valign="middle"><input name="crddat" type="text" id="crddat" size="15" />
                               <script language="JavaScript" type="text/javascript">
                                
                                new tcal ({                                
                                // form name                                
                                'formname': 'form1',                                
                                // input name                                
                                'controlname': 'crddat'
                                 });
                                 </script></td>
                             </tr>
                             <tr>
                               <td height="30" align="left" valign="middle" class="formtxt">Received amount</td>
                               <td height="30" align="left" valign="middle"><input name="crpayable" type="text" id="crpayable" size="15" /></td>
                             </tr>
                             <tr>
                               <td height="30" colspan="2" align="center" valign="middle"><label>
                                 <input type="submit" name="credit_submit" id="credit_submit" value="Submit" />
                               </label></td>
                                       </tr>
                           </table>
                           <?php 
									}
									
									?></td>
                         </tr>
                       </table>
                     </form>
          <br /></td>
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

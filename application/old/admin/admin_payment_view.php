<?php
include("session_making.php");
include("../connection.php");

?>

<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />
<script type="text/javascript">
function typch14()
{
   ty = document.getElementById("type").value;
   document.getElementById("hidmode").value=ty;

}

function typcha14()
{
   tyh = document.getElementById("hidmode").value;
 document.getElementById("type").value=tyh;

}
</script>

<body onLoad="typcha14();" >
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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Payment View</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="right" valign="middle" bgcolor="#F2FAFD">&nbsp;</td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form name="frm" id="frm" method="post">
					 	<table align="center" cellpadding="0" cellspacing="0" width="100%">
							<tr><td height="20" colspan="6">&nbsp;</td>
						  </tr>
							<tr>
								<td width="1%" align="right">
								<a href="admin_payment_details.php"></a></td>
						        <td width="12%" align="right">&nbsp;</td>
						        <td width="17%" align="right">&nbsp;</td>
					          <td width="21%" align="center" class="formtxt">Chose The Payment</td>
				            <td width="15%" align="center" class="formtxt">
						          <label>
						            <select name="type" id="type" onChange="typch14();">
						              <option>-[select]-</option>
						              <option value="Cash">Cash</option>
						              <option value="Credit">Credit</option>
				                  </select>
					              </label>
						     
						          <label>
						          <input name="hidmode" type="hidden" id="hidmode" size="6" value="<?php echo $_POST['type'];?>" />
					            </label></td>
						        <td width="34%" align="right"><a href="admin_payment_details.php"><img src="images/new_ico/add.jpg" alt="img" width="15" height="15" border="0" title="add"/></a><a href="admin_payment_details.php"></a></td>
						  </tr>
							<tr><td colspan="6" align="center" valign="middle"><label>
							  <input type="submit" name="view" id="view" value="view" />
						  </label></td></tr>							
							<tr>
								<td colspan="6">
                                
                                <?php
								$select=$_REQUEST['type'];
								
								if($select=="Cash")
								{ 
								
								 ?>
						
                                    
									<table bgcolor="#F4F4F4" align="center" cellpadding="0" cellspacing="0" width="95%" class="tablebor">
<tr>
											<td width="12%" height="30" align="left" valign="middle" class="formtxt">AWB No</td>
				      <td width="18%" align="left" valign="middle" class="formtxt">Total Amount</td>
					    <td width="21%" align="left" valign="middle" class="formtxt">Received Amount</td>
					    <td width="20%" align="left" valign="middle" class="formtxt">Balance Amount</td>
					    <td colspan="2" align="left" valign="middle" class="formtxt">Date</td>
                      <td width="11%" align="left" valign="middle" class="formtxt">Actions</td>
				            </tr>
										<tr><td colspan="7" align="left" valign="middle"><hr style="color:#F4F4F4;" /></td></tr>
										
													<tr>
														<td align="left" valign="middle" class="fonttab"></td>
													  <td align="left" valign="middle" class="fonttab"></td>
													  <td align="left" valign="middle" class="fonttab"></td>
													  <td align="left" valign="middle" class="fonttab"></td>
													  <td width="1%" align="left" valign="middle" class="fonttab"></td>													
													  <td width="17%" align="left" valign="middle"></td>
</tr>
													 
												<?php
											$select = "select * from t_payment";
											$qry = mysql_query($select);
											while($fetch = mysql_fetch_array($qry)){
											?>
												<tr>
													<td align="left" valign="middle" class="innerformtxt"><?php echo $fetch['f_awbno']; ?></td>
												  <td align="left" valign="middle" class="innerformtxt"><?php echo $fetch['f_tot_amon']; ?></td>
												  <td align="left" valign="middle" class="innerformtxt"><?php echo $fetch['f_payable']; ?></td>
												  <td align="left" valign="middle" class="innerformtxt"><?php echo $fetch['f_balance']; ?></td>
												  <td colspan="2" align="left" valign="middle" class="innerformtxt"><?php echo $fetch['f_paydat']; ?></td>
                                              <td align="left" valign="middle">
														<a href="#" onClick="window.open('cash_modify.php?id=<?php echo $fetch['f_cash_id']; ?>','','width=650,height=450,menubar=1,scrollbars=1,status=1,toolbar=1,resizable=1');"><img src="images/new_ico/edit.jpg" width="15" height="15" border="0" title="Edit" alt="Edit" /></a>													</td>
        </tr>
												 
											<?php } 
										?>
									</table>
				          <?php
									}
									if($select=="Credit")
									{
									?>
                                    <table bgcolor="#F4F4F4" align="center" cellpadding="0" cellspacing="0" width="95%" class="tablebor">
<tr align="left" valign="middle">
							<td width="12%" height="30" class="formtxt">Invoice No</td>
				      <td width="18%" class="formtxt">Total Amount</td>
				      <td width="21%" class="formtxt">Received Amount</td>
				      <td width="20%" class="formtxt">Balance Amount</td>
						    
                      <td width="17%" class="formtxt">Date</td>
                      <td width="12%" class="formtxt">Actions</td>
									  </tr>
										<tr align="left" valign="middle"><td colspan="8"><hr style="color:#F4F4F4;" /></td></tr>
										
													<tr>
														<td align="left" valign="middle" class="fonttab"></td>
													  <td align="left" valign="middle" class="fonttab"></td>
													  <td align="left" valign="middle" class="fonttab"></td>
													  <td align="left" valign="middle" class="fonttab"></td>
													  <td align="left" valign="middle" class="fonttab"></td>
													  <td width="12%" align="left" valign="middle" class="fonttab"></td>													
													  <td width="0%" align="left"></td>
									  </tr>
													 
												<?php
											$select = "select * from t_cqpayment";
											$qry = mysql_query($select);
											while($fetch = mysql_fetch_array($qry)){
											?>
												<tr align="left" valign="middle">
													<td class="innerformtxt"><?php echo $fetch['f_invno']; ?></td>
												  <td class="innerformtxt"><?php echo $fetch['f_totalam']; ?></td>
												  <td class="innerformtxt"><?php echo $fetch['f_payable']; ?></td>
												  <td class="innerformtxt"><?php echo $fetch['f_balance']; ?></td>
													
                                                  <td class="innerformtxt"><?php echo $fetch['f_paydate']; ?></td>
                                                  <td><a href="#" onClick="window.open('credit_modify.php?id=<?php echo $fetch['f_cre_id']; ?>','','width=650,height=450,menubar=1,scrollbars=1,status=1,toolbar=1,resizable=1');"><img src="images/new_ico/edit.jpg" width="15" height="15" border="0" title="Edit" alt="Edit" /></a>													</td>
									  </tr>
												 
											<?php
											 } 
										   ?>
								  </table>
                              <?php 
									}
									
									?>                                  							    </td>
							</tr>
							<tr><td colspan="6">&nbsp;</td></tr>
						</table>	
                        			  </form>          </td>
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
